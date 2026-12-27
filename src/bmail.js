// Bmail: mail between BOS accounts, addressed as name@bmail.bos.
import { Type } from "typebox";
import { ApiError, EmailParams } from "./schemas.js";

const DOMAIN = "@bmail.bos";

const SendBody = Type.Object(
  {
    to: Type.String({ minLength: 1, maxLength: 254 }),
    subject: Type.String({ maxLength: 200 }),
    body: Type.String({ maxLength: 10_000 }),
  },
  { additionalProperties: false },
);

const Message = Type.Object({
  id: Type.Integer(),
  from: Type.String(),
  to: Type.String(),
  subject: Type.String(),
  body: Type.String(),
  createdAt: Type.String({ format: "date-time" }),
  read: Type.Boolean(),
});

const Folder = Type.Union([Type.Literal("inbox"), Type.Literal("sent")]);
const FolderParams = Type.Object({ ...EmailParams.properties, folder: Folder });
// Path parameters arrive as text, so the id is matched as digits and converted.
const IdParam = Type.String({ pattern: "^[1-9][0-9]{0,8}$" });

// Which column says who owns a message in each folder. Never built from user input.
const OWNER = {
  inbox: { email: "recipient_email", deleted: "recipient_deleted" },
  sent: { email: "sender_email", deleted: "sender_deleted" },
};

export async function createMail(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS bos_mail (
      id                serial PRIMARY KEY,
      sender_email      text NOT NULL,
      recipient_email   text NOT NULL,
      sender_bmail      text NOT NULL,
      recipient_bmail   text NOT NULL,
      subject           text NOT NULL,
      body              text NOT NULL,
      created_at        timestamptz NOT NULL DEFAULT now(),
      read              boolean NOT NULL DEFAULT false,
      sender_deleted    boolean NOT NULL DEFAULT false,
      recipient_deleted boolean NOT NULL DEFAULT false
    )`);

  return {
    async list(email, folder) {
      const owner = OWNER[folder];
      const { rows } = await pool.query(
        `SELECT * FROM bos_mail WHERE ${owner.email} = $1 AND NOT ${owner.deleted}
         ORDER BY id DESC LIMIT 100`,
        [email],
      );
      return rows.map((row) => ({
        id: row.id,
        from: row.sender_bmail,
        to: row.recipient_bmail,
        subject: row.subject,
        body: row.body,
        createdAt: row.created_at.toISOString(),
        read: row.read,
      }));
    },

    // Returns false when nobody has that address.
    async send(sender, to, subject, body) {
      const address = to.trim().toLowerCase();
      const bmail = address.includes("@") ? address : address + DOMAIN;
      const { rowCount } = await pool.query(
        `INSERT INTO bos_mail (sender_email, sender_bmail, recipient_email, recipient_bmail, subject, body)
         SELECT $1, $2, email, $3, $4, $5 FROM (
           SELECT email, 1 AS priority FROM bos_users WHERE bmail = $3
           UNION ALL
           -- Forward an address someone has moved away from.
           SELECT email, 2 FROM bos_old_bmail JOIN bos_users USING (email) WHERE bos_old_bmail.bmail = $3
         ) AS found
         ORDER BY priority LIMIT 1`,
        [sender.email, sender.bmail, bmail, subject, body],
      );
      return rowCount === 1;
    },

    async markRead(email, id) {
      const { rowCount } = await pool.query(
        "UPDATE bos_mail SET read = true WHERE id = $1 AND recipient_email = $2 AND NOT recipient_deleted",
        [id, email],
      );
      return rowCount === 1;
    },

    // Deleting removes your copy only; the other person keeps theirs.
    async remove(email, folder, id) {
      const owner = OWNER[folder];
      const { rowCount } = await pool.query(
        `UPDATE bos_mail SET ${owner.deleted} = true
         WHERE id = $1 AND ${owner.email} = $2 AND NOT ${owner.deleted}`,
        [id, email],
      );
      return rowCount === 1;
    },
  };
}

export function registerBmail(app, { store, authorize, errors, security }) {
  const schema = (rest) => ({ security, ...rest, response: { 404: ApiError, ...errors, ...rest.response } });
  const emailOf = (request) => request.params.email.toLowerCase();
  const notFound = (reply) => reply.code(404).send({ error: "Message not found" });

  // The signed-in account's bos_users record, which holds its bmail address.
  const account = async (request, reply) => {
    const user = await store.find(emailOf(request));
    if (!user) reply.code(404).send({ error: "User is not registered" });
    return user;
  };

  app.get(
    "/api/bmail/:email/:folder",
    {
      preValidation: authorize,
      schema: schema({
        params: FolderParams,
        response: { 200: Type.Object({ address: Type.String(), messages: Type.Array(Message) }) },
      }),
    },
    async (request, reply) => {
      const user = await account(request, reply);
      if (!user) return reply;
      return { address: user.bmail, messages: await store.mail.list(user.email, request.params.folder) };
    },
  );

  app.post(
    "/api/bmail/:email",
    {
      preValidation: authorize,
      schema: schema({ params: EmailParams, body: SendBody, response: { 201: Type.Object({ sent: Type.Boolean() }) } }),
    },
    async (request, reply) => {
      const user = await account(request, reply);
      if (!user) return reply;
      const { to, subject, body } = request.body;
      if (!(await store.mail.send(user, to, subject, body))) {
        return reply.code(404).send({ error: "No BOS account has that bmail address" });
      }
      return reply.code(201).send({ sent: true });
    },
  );

  app.post(
    "/api/bmail/:email/inbox/:id/read",
    {
      preValidation: authorize,
      schema: schema({ params: Type.Object({ ...EmailParams.properties, id: IdParam }) }),
    },
    async (request, reply) => {
      const found = await store.mail.markRead(emailOf(request), Number(request.params.id));
      return found ? reply.code(204).send() : notFound(reply);
    },
  );

  app.delete(
    "/api/bmail/:email/:folder/:id",
    {
      preValidation: authorize,
      schema: schema({ params: Type.Object({ ...FolderParams.properties, id: IdParam }) }),
    },
    async (request, reply) => {
      const { folder, id } = request.params;
      const found = await store.mail.remove(emailOf(request), folder, Number(id));
      return found ? reply.code(204).send() : notFound(reply);
    },
  );
}
