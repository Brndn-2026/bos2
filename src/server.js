import { buildApp } from "./app.js";
import { neonVerifier } from "./auth.js";
import { createStore } from "./store.js";
import { createSearchStore } from "./search-store.js";

const {
  DATABASE_URL,
  NEON_AUTH_URL = "https://ep-green-truth-beefnfrj.neonauth.c-9.us-east-2.aws.neon.tech/neondb/auth",
  STORAGE_LIMIT_BYTES = String(1024 ** 3),
  PORT = "8080",
  OWNER_EMAILS = "",
  MONGODB_URI,
  MONGODB_DATABASE = "velo",
  VELO_PUBLIC_ORIGIN = "https://bos-test-production.up.railway.app",
} = process.env;

const limit = Number(STORAGE_LIMIT_BYTES);
if (!Number.isSafeInteger(limit) || limit < 0) {
  throw new Error("STORAGE_LIMIT_BYTES must be a non-negative integer");
}

const owners = OWNER_EMAILS.split(",").map((email) => email.trim().toLowerCase()).filter(Boolean);
const store = DATABASE_URL ? await createStore(DATABASE_URL, limit, owners) : undefined;
if (!store) console.warn("DATABASE_URL is not set: user-data routes will answer 503");
const search = MONGODB_URI
  ? await createSearchStore(MONGODB_URI, MONGODB_DATABASE, VELO_PUBLIC_ORIGIN)
  : undefined;
if (!search) console.warn("MONGODB_URI is not set: Velo search routes will answer 503");

const app = await buildApp({ store, search, verify: neonVerifier(NEON_AUTH_URL), logger: true });
await app.listen({ host: "0.0.0.0", port: Number(PORT) });

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, async () => {
    await app.close();
    await store?.close();
    await search?.close();
  });
}
