import pg from "pg";
import { createMail } from "./bmail.js";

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

  // Picks name@bmail.bos, or name2, name3... so two accounts never share an address.
  const freeBmail = async (client, email) => {
    const name = email.split("@")[0];
    for (let n = 1; ; n++) {
      const bmail = `${name}${n === 1 ? "" : n}@bmail.bos`;
      const { rowCount } = await client.query("SELECT 1 FROM bos_users WHERE bmail = $1", [bmail]);
      if (!rowCount) return bmail;
    }
  };

  return {
    find,
    mail: await createMail(pool),
    async ping() {
      await pool.query("SELECT 1");
    },
    async register(email, userId) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        // One registration at a time, so two can't claim the same address.
        await client.query("SELECT pg_advisory_xact_lock(hashtext('bos_bmail'))");
        const bmail = await freeBmail(client, email);
        const { rows } = await client.query(
          `INSERT INTO bos_users (email, user_id, bmail, storage_limit_bytes)
           VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING RETURNING *`,
          [email, userId, bmail, storageLimitBytes],
        );
        await client.query("COMMIT");
        if (rows[0]) return { user: toUser(rows[0]), created: true };
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
      // The first registration wins; a repeat sign-in gets the stored record back.
      return { user: await find(email), created: false };
    },
    close: () => pool.end(),
  };
}
