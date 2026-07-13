import { DEFAULT_MATCH } from "../../veto-data";

const ROOM = "main";
const CREATE_SQL = `CREATE TABLE IF NOT EXISTS broadcast_state (
  room TEXT PRIMARY KEY NOT NULL,
  payload TEXT NOT NULL,
  updated_at INTEGER NOT NULL
)`;

async function getDatabase() {
  const { env } = await import("cloudflare:workers");
  return env.DB;
}

async function ensureTable() {
  const database = await getDatabase();
  await database.prepare(CREATE_SQL).run();
  return database;
}

export async function GET() {
  const database = await ensureTable();
  const row = await database.prepare("SELECT payload FROM broadcast_state WHERE room = ?").bind(ROOM).first<{ payload: string }>();
  return Response.json(row ? JSON.parse(row.payload) : DEFAULT_MATCH, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const database = await ensureTable();
  const state = await request.json();
  await database.prepare("INSERT INTO broadcast_state (room, payload, updated_at) VALUES (?, ?, ?) ON CONFLICT(room) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at")
    .bind(ROOM, JSON.stringify(state), Date.now()).run();
  return Response.json({ ok: true });
}
