import catalogIndex from "../../catalog-index.json";
import type { Difficulty, Song } from "../../veto-data";

const DATA_URL = "https://dp4p6x0xfi5o9.cloudfront.net/maimai/data.json";
const IMAGE_BASE = "https://dp4p6x0xfi5o9.cloudfront.net/maimai/img/cover/";

type Sheet = { type: string; difficulty: string; level: string; levelValue: number; regions?: Record<string, boolean> };
type CatalogSong = { songId: string; title: string; artist: string; bpm: number; imageName: string; version: string; sheets: Sheet[] };

async function getCatalog() {
  const response = await fetch(DATA_URL, { headers: { Accept: "application/json" }, cache: "no-store" });
  if (!response.ok) throw new Error(`Catalog request failed (${response.status})`);
  return response.json() as Promise<{ songs: CatalogSong[] }>;
}

function expandCatalog(data: { songs: CatalogSong[] }): Song[] {
  const difficulties = new Set(["basic", "advanced", "expert", "master", "remaster"]);
  return data.songs.flatMap((song) => song.sheets
    .filter((sheet) => difficulties.has(sheet.difficulty))
    .map((chart) => ({
      id: `arcade:${song.songId}:${chart.type}:${chart.difficulty}`,
      title: song.title,
      artist: song.artist,
      level: chart.level,
      difficulty: (chart.difficulty === "remaster" ? "Re:MASTER" : chart.difficulty.toUpperCase()) as Difficulty,
      type: chart.type.toUpperCase(),
      version: song.version,
      bpm: song.bpm,
      imageUrl: `${IMAGE_BASE}${song.imageName}`,
    })));
}

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q")?.trim().toLocaleLowerCase() ?? "";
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
