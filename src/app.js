import { fileURLToPath } from "node:url";
import fastifyCors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import fastifySwagger from "@fastify/swagger";
import Fastify from "fastify";
import { registerBmail } from "./bmail.js";
import { registerRoles } from "./roles.js";
import { ApiError, EmailParams, Health, RegisterBody, RenameBody, UserData } from "./schemas.js";
import fastifyWebsocket from "@fastify/websocket";
import { registerBMessage } from "./bmessage.js";
import { registerSearch } from "./search.js";
import { registerSites } from "./sites.js";

// The BOS web pages. Listed one by one so source and repo files are never served.
const PAGES = ["index.html", "login.html", "firsttimesignin.html", "desktop.html", "desktop.js", "desktop.css", "velo.html", "velo-studio.html", "velo-marketplace.html"];

// The BOS pages hosted somewhere else, which call this API from the browser.
// Port 5500 is VS Code Live Server.
const ORIGINS = ["https://bos2.onrender.com", "http://localhost:5500", "http://127.0.0.1:5500"];

export async function buildApp({ store, search, verify, logger = false }) {
  const app = Fastify({
    // Log the route pattern, not the URL: URLs here contain email addresses.
    logger: logger
      ? { serializers: { req: (req) => ({ method: req.method, route: req.routeOptions?.url }) } }
      : false,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });

  await app.register(fastifyCors, {
    origin: ORIGINS,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Authorization", "Content-Type"],
  });

  await app.register(fastifySwagger, {
    openapi: {
      info: { title: "BOS API", version: "0.2.0" },
      components: { securitySchemes: { neonAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" } } },
    },
  });

  app.setErrorHandler((error, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 500) request.log.error(error);
    return reply.code(status).send({ error: status >= 500 ? "Internal server error" : error.message });
  });
  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: "Not found" }));

  // Every user-data request must carry a token for the same email it asks about.
  const authorize = async (request, reply) => {
    const token = request.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return reply.code(401).send({ error: "Missing bearer token" });

    let user;
    try {
      user = await verify(token);
    } catch (error) {
      // A JWKS outage is ours to report, not a bad token.
      const code = error.code;
      if (!code?.startsWith("ERR_J") || code === "ERR_JWKS_TIMEOUT") throw error;
      return reply.code(401).send({ error: "Invalid or expired token" });
    }
    if (!user.emailVerified) return reply.code(403).send({ error: "Email is not verified" });

    const { email } = request.params;
    if (user.email !== email.toLowerCase()) {
      return reply.code(403).send({ error: "You can only access your own data" });
    }
    if (!store) return reply.code(503).send({ error: "DATABASE_URL is not set" });
  };

  const errors = { 400: ApiError, 401: ApiError, 403: ApiError, 500: ApiError, 503: ApiError };
  const security = [{ neonAuth: [] }];

  app.get("/health", { schema: { response: { 200: Health, 503: Health } } }, async (request, reply) => {
    if (!store) return reply.code(503).send({ status: "unavailable", detail: "DATABASE_URL is not set" });
    try {
      await store.ping();
    } catch (error) {
      request.log.error(error);
      return reply.code(503).send({ status: "unavailable", detail: "Database unreachable" });
    }
    return { status: "ok" };
  });

  app.get(
    "/api/user-data/:email",
    {
      preValidation: authorize,
      schema: { security, params: EmailParams, response: { 200: UserData, 404: ApiError, ...errors } },
    },
    async (request, reply) => {
      const user = await store.find(request.params.email.toLowerCase());
      return user ?? reply.code(404).send({ error: "User is not registered" });
    },
  );

  app.post(
    "/api/user-data/:email",
    {
      preValidation: authorize,
      schema: {
        security,
        params: EmailParams,
        body: RegisterBody,
        response: { 200: UserData, 201: UserData, ...errors },
      },
    },
    async (request, reply) => {
      const { user, created } = await store.register(request.params.email.toLowerCase(), request.body.userId);
      return reply.code(created ? 201 : 200).send(user);
    },
  );

  app.patch(
    "/api/user-data/:email",
    {
      preValidation: authorize,
      schema: {
        security,
        params: EmailParams,
        body: RenameBody,
        response: { 200: UserData, 404: ApiError, 409: ApiError, ...errors },
      },
    },
    async (request, reply) => {
      const email = request.params.email.toLowerCase();
      if (!(await store.find(email))) return reply.code(404).send({ error: "User is not registered" });
      const user = await store.rename(email, request.body.name.toLowerCase());
      return user ?? reply.code(409).send({ error: "That address is taken" });
    },
  );
  await app.register(fastifyWebsocket, {
  options: {
    maxPayload: 64 * 1024,
  },
});
  registerBMessage(app, { store, authorize, errors, security });
  registerBmail(app, { store, authorize, errors, security });
  registerRoles(app, { store, authorize, errors, security });
  registerSearch(app, { search });
  registerSites(app, { search, authorize, security });

  app.get("/openapi.json", { schema: { hide: true } }, async () => app.swagger());

  const root = fileURLToPath(new URL("..", import.meta.url));
  await app.register(fastifyStatic, { root, serve: false });
  for (const page of PAGES) {
    app.get(`/${page}`, { schema: { hide: true } }, (_request, reply) => reply.sendFile(page));
  }
  app.get("/", { schema: { hide: true } }, (_request, reply) => reply.sendFile("index.html"));

  return app;
}
