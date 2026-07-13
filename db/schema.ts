import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

export const broadcastState = sqliteTable("broadcast_state", {
  room: text("room").primaryKey(),
  payload: text("payload").notNull(),
  updatedAt: integer("updated_at").notNull(),
});
