import pg from "pg";
import type { UserData } from "./schemas.js";

export interface UserStore {
  ping(): Promise<void>;
  find(email: string): Promise<UserData | undefined>;
  register(email: string, userId: string): Promise<{ user: UserData; created: boolean }>;
  close(): Promise<void>;
}

interface Row {
  email: string;
  user_id: string;
  bmail: string;
  storage_limit_bytes: string;
  storage_used_bytes: string;
  created_at: Date;
}

const toUser = (row: Row): UserData => ({
  userId: row.user_id,
  email: row.email,
  bmail: row.bmail,
  storageLimitBytes: Number(row.storage_limit_bytes),
  storageUsedBytes: Number(row.storage_used_bytes),
  createdAt: row.created_at.toISOString(),
});

export async function createStore(databaseUrl: string, storageLimitBytes: number): Promise<UserStore> {
  const pool = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 10_000 });
  // An idle connection dropping (Neon suspends idle databases) must not crash the process.
  pool.on("error", (error) => console.error("Database connection error:", error.message));

  await pool.query(`
    CREATE TABLE IF NOT EXISTS bos_users (
      email               text PRIMARY KEY,
      user_id             uuid NOT NULL,
      bmail               text NOT NULL,
      storage_limit_bytes bigint NOT NULL,
      storage_used_bytes  bigint NOT NULL DEFAULT 0,
      created_at          timestamptz NOT NULL DEFAULT now()
    )`);

  const find = async (email: string) => {
    const { rows } = await pool.query<Row>("SELECT * FROM bos_users WHERE email = $1", [email]);
    return rows[0] && toUser(rows[0]);
  };

  return {
    find,
    async ping() {
      await pool.query("SELECT 1");
    },
    async register(email, userId) {
      const bmail = `${email.split("@")[0]}@bmail.bos`;
      const { rows } = await pool.query<Row>(
        `INSERT INTO bos_users (email, user_id, bmail, storage_limit_bytes)
         VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING RETURNING *`,
        [email, userId, bmail, storageLimitBytes],
      );
      if (rows[0]) return { user: toUser(rows[0]), created: true };
      // The first registration wins; a repeat sign-in gets the stored record back.
      return { user: (await find(email))!, created: false };
    },
    close: () => pool.end(),
  };
}
