
import { createHash } from "node:crypto";

const DOMAIN = "@bmail.bos";

export async function createBMessage(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS bos_bmessage_conversations (
      id bigserial PRIMARY KEY,
      kind text NOT NULL CHECK (kind IN ('direct', 'group')),
      name text,
      created_by text NOT NULL REFERENCES bos_users(email),
      direct_user_a text REFERENCES bos_users(email),
      direct_user_b text REFERENCES bos_users(email),
      created_at timestamptz NOT NULL DEFAULT now(),
      CHECK (
        (kind = 'direct'
          AND direct_user_a IS NOT NULL
          AND direct_user_b IS NOT NULL
          AND direct_user_a < direct_user_b)
        OR
        (kind = 'group'
          AND direct_user_a IS NULL
          AND direct_user_b IS NULL)
      )
    );

    CREATE UNIQUE INDEX IF NOT EXISTS
      bos_bmessage_direct_unique
      ON bos_bmessage_conversations(direct_user_a, direct_user_b)
      WHERE kind = 'direct';

    CREATE TABLE IF NOT EXISTS bos_bmessage_members (
      conversation_id bigint NOT NULL
        REFERENCES bos_bmessage_conversations(id) ON DELETE CASCADE,
      email text NOT NULL REFERENCES bos_users(email) ON DELETE CASCADE,
      joined_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (conversation_id, email)
    );

    CREATE TABLE IF NOT EXISTS bos_bmessage_messages (
      id bigserial PRIMARY KEY,
      conversation_id bigint NOT NULL
        REFERENCES bos_bmessage_conversations(id) ON DELETE CASCADE,
      sender_email text NOT NULL REFERENCES bos_users(email),
      body text NOT NULL CHECK (length(body) BETWEEN 1 AND 10000),
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS
      bos_bmessage_messages_conversation
      ON bos_bmessage_messages(conversation_id, id DESC);

    CREATE TABLE IF NOT EXISTS bos_bmessage_message_reads (
      message_id bigint NOT NULL
        REFERENCES bos_bmessage_messages(id) ON DELETE CASCADE,
      email text NOT NULL REFERENCES bos_users(email) ON DELETE CASCADE,
      read_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (message_id, email)
    );

    CREATE TABLE IF NOT EXISTS bos_bmessage_socket_tickets (
      ticket_hash text PRIMARY KEY,
      email text NOT NULL REFERENCES bos_users(email) ON DELETE CASCADE,
      expires_at timestamptz NOT NULL
    );
  `);

  // Remove expired tickets periodically when new tickets are issued.
  async function resolveAddress(input) {
    let address = input.trim().toLowerCase();

    if (!address.includes("@")) {
      address += DOMAIN;
    }

    const { rows } = await pool.query(
      `SELECT email, bmail FROM (
        SELECT email, bmail, 1 AS priority
        FROM bos_users
        WHERE LOWER(bmail) = $1 OR LOWER(email) = $1

        UNION ALL

        SELECT u.email, u.bmail, 2 AS priority
        FROM bos_old_bmail old
        JOIN bos_users u USING (email)
        WHERE LOWER(old.bmail) = $1
      ) found
      ORDER BY priority
      LIMIT 1`,
      [address],
    );

    return rows[0] ?? null;
  }

    async function members(conversationId) {
    const { rows } = await pool.query(
      `SELECT m.email,
              u.bmail,
              COALESCE(m.role, 'member') AS role,
              m.joined_at AS "joinedAt"
       FROM bos_bmessage_members m
       JOIN bos_users u ON u.email = m.email
       WHERE m.conversation_id = $1
       ORDER BY m.joined_at ASC`,
      [conversationId],
    );
    return rows;
  }
  

  async function isMember(email, conversationId) {
    const { rowCount } = await pool.query(
      `SELECT 1 FROM bos_bmessage_members
       WHERE email = $1 AND conversation_id = $2`,
      [email, conversationId],
    );

    return rowCount === 1;
  }

  return {
    resolveAddress,

    async searchUsers(email, query) {
      const search = query.trim().toLowerCase();
      if (search.length < 2) return [];

      const pattern = search.replace(/[\\%_]/g, "\\$&") + "%";

      const { rows } = await pool.query(
        `SELECT DISTINCT u.email, u.bmail
         FROM bos_users u
         LEFT JOIN bos_old_bmail old ON old.email = u.email
         WHERE u.email <> $1
           AND (
             LOWER(u.email) LIKE $2 ESCAPE '\\'
             OR LOWER(u.bmail) LIKE $2 ESCAPE '\\'
             OR LOWER(old.bmail) LIKE $2 ESCAPE '\\'
           )
         ORDER BY u.bmail
         LIMIT 20`,
        [email, pattern],
      );

      return rows.map(({ bmail }) => ({ bmail }));
    },

        async createConversation(email, addresses, name) {
      const resolved = new Map();

      for (const address of addresses) {
        const user = await resolveAddress(address);
        if (!user) return null;
        resolved.set(user.email, user);
      }

      resolved.delete(email);

      if (resolved.size === 0) return null;

      const participants = [...new Set([email, ...resolved.keys()])].sort();
      const group = Boolean(name?.trim()) || participants.length > 2;

      if (!group) {
        const [a, b] = participants;

        const { rows } = await pool.query(
          `INSERT INTO bos_bmessage_conversations
             (kind, created_by, direct_user_a, direct_user_b)
           VALUES ('direct', $1, $2, $3)
           ON CONFLICT (direct_user_a, direct_user_b)
             WHERE kind = 'direct'
           DO UPDATE SET direct_user_a = EXCLUDED.direct_user_a
           RETURNING id`,
          [email, a, b],
        );

        const id = rows[0].id;

        await pool.query(
          `INSERT INTO bos_bmessage_members (conversation_id, email)
           SELECT $1, unnest($2::text[])
           ON CONFLICT DO NOTHING`,
          [id, participants],
        );

        return {
          id: Number(id),
          kind: "direct",
          name: null,
          members: await members(id),
        };
      }

      const client = await pool.connect();

      try {
        await client.query("BEGIN");

        const groupName = name?.trim() || "New group";

        const { rows } = await client.query(
          `INSERT INTO bos_bmessage_conversations
             (kind, name, created_by)
           VALUES ('group', $1, $2)
           RETURNING id`,
          [groupName, email],
        );

        const id = rows[0].id;

        await client.query(
          `INSERT INTO bos_bmessage_members (conversation_id, email)
           SELECT $1, unnest($2::text[])`,
          [id, participants],
        );

        await client.query("COMMIT");

        return {
          id: Number(id),
          kind: "group",
          name: groupName,
          members: await members(id),
        };
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },


    async listConversations(email) {
      const { rows } = await pool.query(
        `SELECT
           c.id,
           c.kind,
           c.name,
           c.created_at,
           latest.id AS last_message_id,
           latest.body AS last_message,
           latest.sender_email AS last_sender,
           latest.created_at AS last_message_at,
           (
             SELECT count(*)
             FROM bos_bmessage_messages msg
             WHERE msg.conversation_id = c.id
               AND msg.sender_email <> $1
               AND NOT EXISTS (
                 SELECT 1 FROM bos_bmessage_message_reads r
                 WHERE r.message_id = msg.id AND r.email = $1
               )
           ) AS unread_count
         FROM bos_bmessage_conversations c
         JOIN bos_bmessage_members m ON m.conversation_id = c.id
         LEFT JOIN LATERAL (
           SELECT id, body, sender_email, created_at
           FROM bos_bmessage_messages
           WHERE conversation_id = c.id
           ORDER BY id DESC LIMIT 1
         ) latest ON true
         WHERE m.email = $1
         ORDER BY COALESCE(latest.created_at, c.created_at) DESC
         LIMIT 100`,
        [email],
      );

      return Promise.all(rows.map(async (row) => ({
        id: Number(row.id),
        kind: row.kind,
        name: row.name,
        createdAt: row.created_at.toISOString(),
        lastMessage: row.last_message ?? null,
        lastSender: row.last_sender ?? null,
        lastMessageAt: row.last_message_at?.toISOString() ?? null,
        unreadCount: Number(row.unread_count),
        members: await members(row.id),
      })));
    },

    async listMessages(email, conversationId, before, limit = 50) {
      if (!(await isMember(email, conversationId))) return null;

      const { rows } = await pool.query(
        `SELECT
           msg.id, msg.body, msg.created_at, msg.sender_email,
           u.bmail AS sender_bmail,
           EXISTS (
             SELECT 1 FROM bos_bmessage_message_reads r
             WHERE r.message_id = msg.id AND r.email = $1
           ) AS read
         FROM bos_bmessage_messages msg
         JOIN bos_users u ON u.email = msg.sender_email
         WHERE msg.conversation_id = $2
           AND ($3::bigint IS NULL OR msg.id < $3)
         ORDER BY msg.id DESC
         LIMIT $4`,
        [email, conversationId, before, limit],
      );

      return rows.reverse().map((row) => ({
        id: Number(row.id),
        body: row.body,
        sender: row.sender_bmail,
        createdAt: row.created_at.toISOString(),
        read: row.read,
      }));
    },

    async sendMessage(email, conversationId, body) {
      if (!(await isMember(email, conversationId))) return null;

      const { rows } = await pool.query(
        `INSERT INTO bos_bmessage_messages
           (conversation_id, sender_email, body)
         VALUES ($1, $2, $3)
         RETURNING id, body, created_at`,
        [conversationId, email, body],
      );

      const row = rows[0];
      const user = await pool.query(
        "SELECT bmail FROM bos_users WHERE email = $1",
        [email],
      );

      return {
        message: {
          id: Number(row.id),
          body: row.body,
          sender: user.rows[0].bmail,
          createdAt: row.created_at.toISOString(),
        },
        members: await members(conversationId),
      };
    },

    async markRead(email, conversationId) {
      if (!(await isMember(email, conversationId))) return false;

      await pool.query(
        `INSERT INTO bos_bmessage_message_reads (message_id, email)
         SELECT id, $1
         FROM bos_bmessage_messages
         WHERE conversation_id = $2 AND sender_email <> $1
         ON CONFLICT DO NOTHING`,
        [email, conversationId],
      );

      return true;
    },

    async issueSocketTicket(email) {
      const { randomBytes } = await import("node:crypto");
      const ticket = randomBytes(32).toString("base64url");
      const hash = createHash("sha256").update(ticket).digest("hex");

      await pool.query(
        `DELETE FROM bos_bmessage_socket_tickets
         WHERE expires_at < now()`,
      );

      await pool.query(
        `INSERT INTO bos_bmessage_socket_tickets
           (ticket_hash, email, expires_at)
         VALUES ($1, $2, now() + interval '60 seconds')`,
        [hash, email],
      );

      return ticket;
    },

    async consumeSocketTicket(ticket) {
      const hash = createHash("sha256").update(ticket).digest("hex");

      const { rows } = await pool.query(
        `DELETE FROM bos_bmessage_socket_tickets
         WHERE ticket_hash = $1 AND expires_at > now()
         RETURNING email`,
        [hash],
      );

      return rows[0]?.email ?? null;
    },

    async getMembers(conversationId) {
      return members(conversationId);
    },
  };
}
