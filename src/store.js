import pg from "pg";

const toUser = (row) => ({
  userId: row.user_id,
  email: row.email,
  bmail: row.bmail,
  storageLimitBytes: Number(row.storage_limit_bytes),
  storageUsedBytes: Number(row.storage_used_bytes),
  createdAt: row.created_at.toISOString(),
});

export async function createStore(databaseUrl, storageLimitBytes) {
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

  const find = async (email) => {
    const { rows } = await pool.query("SELECT * FROM bos_users WHERE email = $1", [email]);
    return rows[0] && toUser(rows[0]);
  };

  return {
    find,
    async ping() {
      await pool.query("SELECT 1");
    },
    async register(email, userId) {
      const bmail = `${email.split("@")[0]}@bmail.bos`;
      const { rows } = await pool.query(
        `INSERT INTO bos_users (email, user_id, bmail, storage_limit_bytes)
         VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING RETURNING *`,
        [email, userId, bmail, storageLimitBytes],
      );
      if (rows[0]) return { user: toUser(rows[0]), created: true };
      // The first registration wins; a repeat sign-in gets the stored record back.
      return { user: await find(email), created: false };
    },
    close: () => pool.end(),
  };
}
