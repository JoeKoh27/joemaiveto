import catalogIndex from "../../catalog-index.json";
import type { Difficulty, Song } from "../../veto-data";

const DATA_URL = "https://dp4p6x0xfi5o9.cloudfront.net/maimai/data.json";
const IMAGE_BASE = "https://dp4p6x0xfi5o9.cloudfront.net/maimai/img/cover/";
const SNAPSHOT_FORMAT = "maimai-arcade-songs-snapshot";
const INTENTIONAL_BLANK_TITLE_COVER = "577544f0f2dc0f385f067b83abd178eb48e497e958bb9ba88d9a5fb14726e02e.png";

type Sheet = { type?: string; difficulty?: string; level?: string; levelValue?: number; regions?: Record<string, boolean> };
type CatalogSong = { songId?: string; title?: string; artist?: string; bpm?: number; imageName?: string; version?: string; sheets?: Sheet[] };

async function getCatalog() {
  const response = await fetch(DATA_URL, { headers: { Accept: "application/json" }, cache: "no-store" });
  if (!response.ok) throw new Error(`Catalog request failed (${response.status})`);
  return response.json() as Promise<{ songs: CatalogSong[] }>;
}

function expandCatalog(data: { songs: CatalogSong[] }): Song[] {
  const difficulties = new Set(["basic", "advanced", "expert", "master", "remaster"]);
  const textOrUnknown = (value: unknown) => typeof value === "string" && value.trim() ? value : "Unknown";
  return data.songs.flatMap((song, songIndex) => (Array.isArray(song.sheets) ? song.sheets : []).flatMap((chart, chartIndex) => {
    const chartDifficulty = typeof chart.difficulty === "string" ? chart.difficulty.trim().toLowerCase() : "";
    if (!difficulties.has(chartDifficulty)) return [];
    const chartType = typeof chart.type === "string" && chart.type.trim() ? chart.type.trim() : "unknown";
    const songId = typeof song.songId === "string" && song.songId.trim() ? song.songId : "";
    const imageName = typeof song.imageName === "string" && song.imageName.trim() ? song.imageName.trim() : "";
    const intentionalBlankTitle = imageName === INTENTIONAL_BLANK_TITLE_COVER && song.artist === "x0o0x_";
    return [{
      id: songId ? `arcade:${songId}:${chartType.toLowerCase()}:${chartDifficulty}` : `arcade:unknown-${songIndex + 1}-${chartIndex + 1}`,
      title: intentionalBlankTitle ? "" : textOrUnknown(song.title),
      artist: textOrUnknown(song.artist),
      level: textOrUnknown(chart.level),
      difficulty: (chartDifficulty === "remaster" ? "Re:MASTER" : chartDifficulty.toUpperCase()) as Difficulty,
      type: chartType.toUpperCase(),
      version: textOrUnknown(song.version),
      bpm: typeof song.bpm === "number" && Number.isFinite(song.bpm) ? song.bpm : undefined,
      imageUrl: imageName ? `${IMAGE_BASE}${imageName}` : undefined,
      intentionalBlankTitle: intentionalBlankTitle || undefined,
    }];
  }));
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  if (params.get("snapshot") === "download") {
    try {
      const createdAt = new Date().toISOString();
      const snapshot = { format: SNAPSHOT_FORMAT, version: 1, createdAt, source: DATA_URL, songs: expandCatalog(await getCatalog()) };
      return new Response(JSON.stringify(snapshot), { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="maimai-arcade-songs-${createdAt.slice(0, 10)}.json"`, "Cache-Control": "no-store" } });
    } catch (error) {
      console.error("maimai snapshot download failed", error);
      return Response.json({ error: "The live arcade-songs database is unavailable, so a fresh snapshot could not be created." }, { status: 503 });
    }
  }
  const query = params.get("q")?.trim().toLocaleLowerCase() ?? "";
  if (query.length < 2) return Response.json({ songs: [] });
  try {
    const songs = expandCatalog(await getCatalog()).filter((song) => `${song.title} ${song.artist}`.toLocaleLowerCase().includes(query)).sort((a, b) => Number.parseFloat(b.level) - Number.parseFloat(a.level)).slice(0, 24);
    return Response.json({ songs, source: "arcade-songs live database" }, { headers: { "Cache-Control": "public, max-age=60" } });
  } catch (error) {
    console.error("maimai catalog import failed", error);
    const songs = catalogIndex.filter((song) => `${song.title} ${song.artist}`.toLocaleLowerCase().includes(query)).slice(0, 24);
    return Response.json({ songs, source: "arcade-songs snapshot" }, { headers: { "Cache-Control": "public, max-age=60" } });
  }
}

type PlaylistEntry = { title?: string; type?: string; difficulty?: string };

export async function POST(request: Request) {
  const body = await request.json() as { entries?: PlaylistEntry[] };
  const entries = Array.isArray(body.entries) ? body.entries.slice(0, 200) : [];
  const normalize = (value: string | undefined) => (value ?? "").normalize("NFKC").trim().toLocaleLowerCase();
  let index: Song[];
  let source = "arcade-songs live database";
  try {
    index = expandCatalog(await getCatalog());
  } catch (error) {
    console.error("live maimai YAML import failed", error);
    index = catalogIndex as Song[];
    source = "arcade-songs snapshot fallback";
  }
  const songs: Song[] = [];
  const missing: PlaylistEntry[] = [];
  for (const entry of entries) {
    const title = normalize(entry.title);
    const type = normalize(entry.type);
    const requestedDifficulty = normalize(entry.difficulty);
    const difficulty = requestedDifficulty === "remaster" || requestedDifficulty === "re:master" ? "re:master" : requestedDifficulty;
    const song = index.find((item) => normalize(item.title) === title && normalize(item.type) === type && normalize(item.difficulty) === difficulty);
    if (song && !songs.some((item) => item.id === song.id)) songs.push(song);
    else if (!song) missing.push(entry);
  }
  return Response.json({ songs, missing, source });
}
