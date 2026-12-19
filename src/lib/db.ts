import postgres from "postgres";

// Supabase pooler in transaction mode does not support prepared statements.
const g = globalThis as unknown as { sql?: postgres.Sql };
export const sql = (g.sql ??= postgres(process.env.DATABASE_URL!, { prepare: false, max: 5 }));

export async function logEvent(ticketId: string | null, type: string, payload?: unknown) {
  await sql`insert into events (ticket_id, type, payload) values (${ticketId}, ${type}, ${payload ? sql.json(payload as never) : null})`;
}
