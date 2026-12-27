import pg from "pg";
import { createMail } from "./bmail.js";
import { createBMessage } from "./bmessage-store.js";

export async function createStore(databaseUrl, storageLimitBytes, ownerEmails = []) {
  const owners = new Set(ownerEmails);
  const roleOf = (row) => (owners.has(row.email) ? "owner" : row.role);
  const toUser = (row) => ({
    userId: row.user_id,
    email: row.email,
    bmail: row.bmail,
    role: roleOf(row),
    storageLimitBytes: Number(row.storage_limit_bytes),
    storageUsedBytes: Number(row.storage_used_bytes),
    createdAt: row.created_at.toISOString(),
  });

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

  await pool.query("ALTER TABLE bos_users ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'user'");

  const find = async (email) => {
    const { rows } = await pool.query("SELECT * FROM bos_users WHERE email = $1", [email]);
    return rows[0] && toUser(rows[0]);
  };

  // Addresses people have moved away from. They stay theirs, so nobody else gets their mail.
  await pool.query("CREATE TABLE IF NOT EXISTS bos_old_bmail (bmail text PRIMARY KEY, email text NOT NULL)");

  const taken = async (client, bmail, email) => {
    const { rowCount } = await client.query(
      `SELECT 1 FROM bos_users WHERE bmail = $1 AND email <> $2
       UNION ALL SELECT 1 FROM bos_old_bmail WHERE bmail = $1 AND email <> $2`,
      [bmail, email],
    );
    return rowCount > 0;
  };

  // Picks name@bmail.bos, or name2, name3... so two accounts never share an address.
  const freeBmail = async (client, email) => {
    const name = email.split("@")[0];
    for (let n = 1; ; n++) {
      const bmail = `${name}${n === 1 ? "" : n}@bmail.bos`;
      if (!(await taken(client, bmail, email))) return bmail;
    }
  };

  // One address change at a time, so two can't claim the same one.
  const withAddressLock = async (work) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext('bos_bmail'))");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  };

  return {
    find,
    async findByBmail(bmail) {
      const { rows } = await pool.query("SELECT * FROM bos_users WHERE bmail = $1", [bmail]);
      return rows[0] && toUser(rows[0]);
    },
    async members() {
      const { rows } = await pool.query("SELECT email, bmail, role FROM bos_users ORDER BY bmail");
      return rows.map((row) => ({ bmail: row.bmail, role: roleOf(row) }));
    },
    async setRole(email, role) {
      await pool.query("UPDATE bos_users SET role = $2 WHERE email = $1", [email, role]);
    },
    mail: await createMail(pool),
    bmessage: await createBMessage(pool),
    async ping() {
      await pool.query("SELECT 1");
    },
    async register(email, userId) {
      const row = await withAddressLock(async (client) => {
        const bmail = await freeBmail(client, email);
        const { rows } = await client.query(
          `INSERT INTO bos_users (email, user_id, bmail, storage_limit_bytes)
           VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING RETURNING *`,
          [email, userId, bmail, storageLimitBytes],
        );
        return rows[0];
      });
      // The first registration wins; a repeat sign-in gets the stored record back.
      return row ? { user: toUser(row), created: true } : { user: await find(email), created: false };
    },
    // Returns nothing when the address belongs to someone else.
    async rename(email, name) {
      const bmail = `${name}@bmail.bos`;
      return withAddressLock(async (client) => {
        if (await taken(client, bmail, email)) return undefined;
        await client.query(
          `INSERT INTO bos_old_bmail (bmail, email)
           SELECT bmail, email FROM bos_users WHERE email = $1 ON CONFLICT (bmail) DO NOTHING`,
          [email],
        );
        const { rows } = await client.query("UPDATE bos_users SET bmail = $2 WHERE email = $1 RETURNING *", [email, bmail]);
        return toUser(rows[0]);
      });
    },
    close: () => pool.end(),
  };
}
