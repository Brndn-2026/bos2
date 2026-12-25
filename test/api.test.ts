import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import pg from "pg";
import { buildApp } from "../src/app.js";
import { neonVerifier } from "../src/auth.js";
import { createStore, type UserStore } from "../src/store.js";

const DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://bos:bos@localhost:5432/bos";
const AUTH_URL = "https://auth.example.test/neondb/auth";
const email = `test-${Date.now()}@example.com`;
const userId = "7b0f4c1e-2a53-4d0e-9a1b-3f2f6f0d8c11";

let store: UserStore;
let app: Awaited<ReturnType<typeof buildApp>>;
let token: (claims?: Record<string, unknown>, expires?: string) => Promise<string>;

before(async () => {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA");
  const jwks = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), alg: "EdDSA" }] });
  token = (claims = {}, expires = "5m") =>
    new SignJWT({ email, emailVerified: true, ...claims })
      .setProtectedHeader({ alg: "EdDSA" })
      .setSubject("user-1")
      .setIssuer("https://auth.example.test")
      .setAudience("https://auth.example.test")
      .setExpirationTime(expires)
      .sign(privateKey);
  store = await createStore(DATABASE_URL, 1000);
  app = await buildApp({ store, verify: neonVerifier(AUTH_URL, jwks) });
});

after(async () => {
  await app.close();
  await store.close();
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  await client.query("DELETE FROM bos_users WHERE email = $1", [email]);
  await client.end();
});

const call = async (method: "GET" | "POST", jwt?: string, payload?: object, who = email) =>
  app.inject({
    method,
    url: `/api/user-data/${encodeURIComponent(who)}`,
    headers: jwt ? { authorization: `Bearer ${jwt}` } : {},
    ...(payload && { payload }),
  });

test("rejects missing, garbage and expired tokens", async () => {
  assert.equal((await call("GET")).statusCode, 401);
  assert.equal((await call("GET", "nope")).statusCode, 401);
  assert.equal((await call("GET", await token({}, "-1m"))).statusCode, 401);
});

test("rejects other users and unverified emails", async () => {
  assert.equal((await call("GET", await token(), undefined, "someone@else.com")).statusCode, 403);
  assert.equal((await call("GET", await token({ emailVerified: false }))).statusCode, 403);
});

test("validates the body", async () => {
  assert.equal((await call("POST", await token(), { userId: "abc" })).statusCode, 400);
  assert.equal((await call("POST", await token(), { userId, admin: true })).statusCode, 400);
});

test("registers once, then returns the stored record", async () => {
  const jwt = await token();
  assert.equal((await call("GET", jwt)).statusCode, 404);

  const first = await call("POST", jwt, { userId });
  assert.equal(first.statusCode, 201);
  assert.equal(first.json().storageLimitBytes, 1000);

  const again = await call("POST", jwt, { userId: "11111111-1111-4111-8111-111111111111" });
  assert.equal(again.statusCode, 200);
  assert.equal(again.json().userId, userId);
  assert.deepEqual((await call("GET", jwt)).json(), first.json());
});

test("serves the pages but not the source", async () => {
  assert.equal((await app.inject("/desktop.html")).statusCode, 200);
  for (const url of ["/package.json", "/src/server.ts", "/ISSUES.txt", "/.github/copilot-memories.jsonl"]) {
    assert.equal((await app.inject(url)).statusCode, 404, url);
  }
});
