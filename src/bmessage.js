
import { Type } from "typebox";

const Id = Type.String({ pattern: "^[1-9][0-9]{0,17}$" });

const Params = Type.Object({
  email: Type.String({ format: "email", maxLength: 254 }),
  conversationId: Id,
});

const EmailOnly = Type.Object({
  email: Type.String({ format: "email", maxLength: 254 }),
});

const CreateBody = Type.Object({
  participants: Type.Array(
    Type.String({ minLength: 1, maxLength: 254 }),
    { minItems: 1, maxItems: 49 },
  ),
  name: Type.Optional(Type.String({ minLength: 1, maxLength: 80 })),
}, { additionalProperties: false });

const AddMembersBody = Type.Object({
  participants: Type.Array(
    Type.String({ minLength: 1, maxLength: 254 }),
    { minItems: 1, maxItems: 49 },
  ),
}, { additionalProperties: false });

const SendBody = Type.Object({
  body: Type.String({ minLength: 1, maxLength: 10000 }),
}, { additionalProperties: false });

const RenameBody = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 80 }),
}, { additionalProperties: false });

const SearchQuery = Type.Object({
  q: Type.String({ minLength: 2, maxLength: 254 }),
});

const MessageQuery = Type.Object({
  before: Type.Optional(Type.String({ pattern: "^[1-9][0-9]{0,17}$" })),
  limit: Type.Optional(Type.String({ pattern: "^[1-9][0-9]?$" })),
});

const TicketQuery = Type.Object({
  ticket: Type.String({ minLength: 40, maxLength: 100 }),
});

const ErrorResponse = Type.Object({
  error: Type.String(),
});

const schema = (rest, security, errors) => ({
  security,
  ...rest,
  response: {
    400: ErrorResponse,
    401: ErrorResponse,
    403: ErrorResponse,
    404: ErrorResponse,
    500: ErrorResponse,
    503: ErrorResponse,
    ...errors,
    ...rest.response,
  },
});

export function registerBMessage(app, { store, authorize, errors, security }) {
  app.decorate("bmessageConnections", new Map());

  app.decorate("bmessageBroadcast", (emails, event) => {
    const payload = JSON.stringify(event);

    for (const email of new Set(emails)) {
      const connections = app.bmessageConnections.get(email);
      if (!connections) continue;

      for (const socket of connections) {
        if (socket.readyState === 1) {
          socket.send(payload);
        }
      }
    }
  });

  const notFound = (reply) =>
    reply.code(404).send({ error: "Conversation or resource not found" });

  const account = async (request, reply) => {
    const user = await store.find(request.params.email.toLowerCase());

    if (!user) {
      reply.code(404).send({ error: "User is not registered" });
      return null;
    }

    return user;
  };

  const idOf = (request) => Number(request.params.conversationId);

  const notifyMembers = (members, event) => {
    app.bmessageBroadcast(
      members.map((member) => member.email),
      event,
    );
  };

  // Search users by email, current BMail, or old BMail.
  app.get(
    "/api/bmessage/:email/users",
    {
      preValidation: authorize,
      schema: schema({
        params: EmailOnly,
        querystring: SearchQuery,
      }, security, errors),
    },
    async (request, reply) => {
      const user = await account(request, reply);
      if (!user) return reply;

      return {
        users: await store.bmessage.searchUsers(
          user.email,
          request.query.q,
        ),
      };
    },
  );

  // Create a direct conversation or group conversation.
  app.post(
    "/api/bmessage/:email/conversations",
    {
      preValidation: authorize,
      schema: schema({
        params: EmailOnly,
        body: CreateBody,
        response: {
          201: Type.Object({
            id: Type.Integer(),
            kind: Type.String(),
            name: Type.Union([Type.String(), Type.Null()]),
            members: Type.Array(Type.Object({
              bmail: Type.String(),
              role: Type.String(),
              joinedAt: Type.String(),
            })),
          }),
        },
      }, security, errors),
    },
    async (request, reply) => {
      const user = await account(request, reply);
      if (!user) return reply;

      const result = await store.bmessage.createConversation(
        user.email,
        request.body.participants,
        request.body.name,
      );

      if (!result) {
        return reply.code(404).send({
          error: "One or more recipients could not be found",
        });
      }

      notifyMembers(result.members, {
        type: "conversation:created",
        conversationId: result.id,
      });

            return reply.code(201).send({
        ...result,
        members: result.members.map(({ bmail, role, joinedAt }) => ({
          bmail,
          role: role || "member",
          joinedAt,
        })),
      });
    },
  );

  // List conversations.
  app.get(
    "/api/bmessage/:email/conversations",
    {
      preValidation: authorize,
      schema: schema({ params: EmailOnly }, security, errors),
    },
    async (request, reply) => {
      const user = await account(request, reply);
      if (!user) return reply;

      const conversations = await store.bmessage.listConversations(user.email);

      return {
        conversations: conversations.map((conversation) => ({
          ...conversation,
          members: conversation.members.map(
            ({ bmail, role, joinedAt }) => ({ bmail, role, joinedAt }),
          ),
        })),
      };
    },
  );

  // Retrieve paginated messages.
  app.get(
    "/api/bmessage/:email/conversations/:conversationId/messages",
    {
      preValidation: authorize,
      schema: schema({
        params: Params,
        querystring: MessageQuery,
      }, security, errors),
    },
    async (request, reply) => {
      const user = await account(request, reply);
      if (!user) return reply;

      const limit = Math.min(Number(request.query.limit ?? 50), 100);

      const messages = await store.bmessage.listMessages(
        user.email,
        idOf(request),
        request.query.before ? Number(request.query.before) : null,
        limit,
      );

      if (!messages) return notFound(reply);

      return { messages };
    },
  );

  // Send a message.
  app.post(
    "/api/bmessage/:email/conversations/:conversationId/messages",
    {
      preValidation: authorize,
      schema: schema({
        params: Params,
        body: SendBody,
        response: {
          201: Type.Object({
            id: Type.Integer(),
            body: Type.String(),
            sender: Type.String(),
            createdAt: Type.String(),
          }),
        },
      }, security, errors),
    },
    async (request, reply) => {
      const user = await account(request, reply);
      if (!user) return reply;

      const result = await store.bmessage.sendMessage(
        user.email,
        idOf(request),
        request.body.body,
      );

      if (!result) return notFound(reply);

      notifyMembers(result.members, {
        type: "message:new",
        conversationId: idOf(request),
        message: result.message,
      });

      return reply.code(201).send(result.message);
    },
  );

  // Mark incoming messages as read.
  app.post(
    "/api/bmessage/:email/conversations/:conversationId/read",
    {
      preValidation: authorize,
      schema: schema({ params: Params }, security, errors),
    },
    async (request, reply) => {
      const user = await account(request, reply);
      if (!user) return reply;

      const found = await store.bmessage.markRead(
        user.email,
        idOf(request),
      );

      if (!found) return notFound(reply);

      const members = await store.bmessage.getMembers(idOf(request));

      notifyMembers(members, {
        type: "message:read",
        conversationId: idOf(request),
        reader: user.bmail,
      });

      return reply.code(204).send();
    },
  );

  // Add members. Only group admins can do this.
  app.post(
    "/api/bmessage/:email/conversations/:conversationId/members",
    {
      preValidation: authorize,
      schema: schema({
        params: Params,
        body: AddMembersBody,
      }, security, errors),
    },
    async (request, reply) => {
      const user = await account(request, reply);
      if (!user) return reply;

      const members = await store.bmessage.addMembers(
        user.email,
        idOf(request),
        request.body.participants,
      );

      if (!members) return notFound(reply);

      notifyMembers(members, {
        type: "member:added",
        conversationId: idOf(request),
      });

      return {
        members: members.map(({ bmail, role, joinedAt }) => ({
          bmail,
          role,
          joinedAt,
        })),
      };
    },
  );

  // Remove a member. Only group admins can do this.
  app.delete(
    "/api/bmessage/:email/conversations/:conversationId/members/:target",
    {
      preValidation: authorize,
      schema: schema({
        params: Type.Object({
          ...Params.properties,
          target: Type.String({ minLength: 1, maxLength: 254 }),
        }),
      }, security, errors),
    },
    async (request, reply) => {
      const user = await account(request, reply);
      if (!user) return reply;

      const target = await store.bmessage.resolveAddress(request.params.target);
      if (!target) return notFound(reply);

      const result = await store.bmessage.removeMember(
        user.email,
        idOf(request),
        target.email,
      );

      if (!result) return notFound(reply);

      if (result.error) {
        return reply.code(409).send({ error: result.error });
      }

      app.bmessageBroadcast([target.email], {
        type: "member:removed",
        conversationId: idOf(request),
      });

      notifyMembers(result.members, {
        type: "member:removed",
        conversationId: idOf(request),
      });

      return {
        members: result.members.map(({ bmail, role, joinedAt }) => ({
          bmail,
          role,
          joinedAt,
        })),
      };
    },
  );

  // Leave a group.
  app.post(
    "/api/bmessage/:email/conversations/:conversationId/leave",
    {
      preValidation: authorize,
      schema: schema({ params: Params }, security, errors),
    },
    async (request, reply) => {
      const user = await account(request, reply);
      if (!user) return reply;

      const result = await store.bmessage.leaveGroup(
        user.email,
        idOf(request),
      );

      if (!result) return notFound(reply);

      notifyMembers(result.members, {
        type: "member:left",
        conversationId: idOf(request),
        bmail: user.bmail,
      });

      return reply.code(204).send();
    },
  );

  // Rename group. Admin only.
  app.patch(
    "/api/bmessage/:email/conversations/:conversationId",
    {
      preValidation: authorize,
      schema: schema({
        params: Params,
        body: RenameBody,
      }, security, errors),
    },
    async (request, reply) => {
      const user = await account(request, reply);
      if (!user) return reply;

      const result = await store.bmessage.renameGroup(
        user.email,
        idOf(request),
        request.body.name.trim(),
      );

      if (!result) return notFound(reply);

      const members = await store.bmessage.getMembers(idOf(request));

      notifyMembers(members, {
        type: "conversation:renamed",
        conversationId: idOf(request),
        name: result.name,
      });

      return result;
    },
  );

  // Delete group for everyone. Admin only.
  app.delete(
    "/api/bmessage/:email/conversations/:conversationId",
    {
      preValidation: authorize,
      schema: schema({ params: Params }, security, errors),
    },
    async (request, reply) => {
      const user = await account(request, reply);
      if (!user) return reply;

      const members = await store.bmessage.getMembers(idOf(request));
      const deleted = await store.bmessage.deleteGroup(
        user.email,
        idOf(request),
      );

      if (!deleted) return notFound(reply);

      notifyMembers(members, {
        type: "conversation:deleted",
        conversationId: idOf(request),
      });

      return reply.code(204).send();
    },
  );

  // Create short-lived WebSocket ticket.
  app.post(
    "/api/bmessage/:email/socket-ticket",
    {
      preValidation: authorize,
      schema: schema({
        params: EmailOnly,
        response: {
          200: Type.Object({ ticket: Type.String() }),
        },
      }, security, errors),
    },
    async (request, reply) => {
      const user = await account(request, reply);
      if (!user) return reply;

      return {
        ticket: await store.bmessage.issueSocketTicket(user.email),
      };
    },
  );

  // WebSocket handshake.
  app.get(
    "/api/bmessage/ws",
    {
      websocket: true,
      schema: {
        hide: true,
        querystring: TicketQuery,
      },
      preValidation: async (request, reply) => {
        const email = await store.bmessage.consumeSocketTicket(
          request.query.ticket,
        );

        if (!email) {
          return reply.code(401).send({ error: "Invalid or expired ticket" });
        }

        const user = await store.find(email);

        if (!user) {
          return reply.code(401).send({ error: "Account not found" });
        }

        request.bmessageUser = user;
      },
    },
    (socket, request) => {
      const user = request.bmessageUser;
      const email = user.email;

      let connections = app.bmessageConnections.get(email);

      if (!connections) {
        connections = new Set();
        app.bmessageConnections.set(email, connections);
      }

      connections.add(socket);

      const send = (event) => {
        if (socket.readyState === 1) {
          socket.send(JSON.stringify(event));
        }
      };

      const broadcastPresence = async (online) => {
        const conversations =
          await store.bmessage.listConversations(email);

        for (const conversation of conversations) {
          notifyMembers(
            conversation.members.filter(
              (member) => member.email !== email,
            ),
            {
              type: "presence:update",
              bmail: user.bmail,
              online,
            },
          );
        }
      };

      send({ type: "connected", bmail: user.bmail });

      broadcastPresence(true).catch(() => {});

      let eventCount = 0;
      let eventWindow = Date.now();

      socket.on("message", async (raw) => {
        try {
          if (raw.length > 4096) {
            socket.close(1009, "Message too large");
            return;
          }

          if (Date.now() - eventWindow >= 10000) {
            eventCount = 0;
            eventWindow = Date.now();
          }

          eventCount++;

          if (eventCount > 50) {
            socket.close(1008, "Rate limit exceeded");
            return;
          }

          const event = JSON.parse(raw.toString());

          if (
            !["typing:start", "typing:stop"].includes(event.type) ||
            !/^[1-9][0-9]{0,17}$/.test(String(event.conversationId))
          ) {
            return;
          }

          const id = Number(event.conversationId);
          const members = await store.bmessage.getMembers(id);

          if (!members.some((member) => member.email === email)) {
            return;
          }

          notifyMembers(
            members.filter((member) => member.email !== email),
            {
              type: event.type,
              conversationId: id,
              bmail: user.bmail,
            },
          );
        } catch {
          send({ type: "error", error: "Invalid event" });
        }
      });

      socket.on("close", () => {
        const current = app.bmessageConnections.get(email);
        if (!current) return;

        current.delete(socket);

        if (current.size === 0) {
          app.bmessageConnections.delete(email);
          broadcastPresence(false).catch(() => {});
        }
      });

      socket.on("error", () => {});
    },
  );
}
