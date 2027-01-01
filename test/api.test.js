import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import pg from "pg";
import { buildApp } from "../src/app.js";
import { neonVerifier } from "../src/auth.js";
import { createStore } from "../src/store.js";

const DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://bos:bos@localhost:5432/bos";
const OWNER = `owner-${Date.now()}@example.com`;
const AUTH_URL = "https://auth.example.test/neondb/auth";
const email = `test-${Date.now()}@example.com`;
const userId = "7b0f4c1e-2a53-4d0e-9a1b-3f2f6f0d8c11";

let store;
let app;
let token;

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
  store = await createStore(DATABASE_URL, 1000, [OWNER]);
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

const call = async (method, jwt, payload, who = email) =>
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
  assert.equal((await app.inject("/velo.html")).statusCode, 200);
  for (const url of ["/package.json", "/src/server.js", "/ISSUES.txt", "/.github/copilot-memories.jsonl"]) {
    assert.equal((await app.inject(url)).statusCode, 404, url);
  }
});

test("sends, reads and deletes bmail between accounts", async () => {
  const other = `other-${Date.now()}@example.com`;
  const mine = await token();
  const theirs = await token({ email: other });
  const req = (method, url, jwt, payload) =>
    app.inject({ method, url, headers: { authorization: `Bearer ${jwt}` }, ...(payload && { payload }) });
  const box = (who, jwt, folder) => req("GET", `/api/bmail/${who}/${folder}`, jwt);

  await call("POST", mine, { userId });
  // Same name at a different provider must get a different bmail address.
  const twin = `${email.split("@")[0]}@other.example`;
  const twinJwt = await token({ email: twin });
  const a = (await call("POST", mine, { userId })).json().bmail;
  const b = (await call("POST", twinJwt, { userId }, twin)).json().bmail;
  assert.notEqual(a, b);
  const { bmail } = (await call("POST", theirs, { userId }, other)).json();

  const message = { to: bmail, subject: "Hi", body: "<b>hello</b>" };
  assert.equal((await req("POST", `/api/bmail/${email}`, mine, message)).statusCode, 201);
  assert.equal((await req("POST", `/api/bmail/${email}`, mine, { ...message, to: "nobody-here" })).statusCode, 404);
  assert.equal((await box(other, mine, "inbox")).statusCode, 403);

  const [received] = (await box(other, theirs, "inbox")).json().messages;
  assert.equal(received.body, message.body);
  assert.equal(received.read, false);
  // The sender can't mark it read or delete the recipient's copy.
  assert.equal((await req("POST", `/api/bmail/${email}/inbox/${received.id}/read`, mine)).statusCode, 404);
  assert.equal((await req("DELETE", `/api/bmail/${email}/inbox/${received.id}`, mine)).statusCode, 404);
  assert.equal((await req("POST", `/api/bmail/${other}/inbox/${received.id}/read`, theirs)).statusCode, 204);
  assert.equal((await req("DELETE", `/api/bmail/${other}/inbox/${received.id}`, theirs)).statusCode, 204);
  assert.equal((await box(other, theirs, "inbox")).json().messages.length, 0);
  assert.equal((await box(email, mine, "sent")).json().messages.length, 1);

  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  await client.query("DELETE FROM bos_mail WHERE sender_email = $1", [email]);
  await client.query("DELETE FROM bos_users WHERE email = ANY($1)", [[other, twin]]);
  await client.end();
});

test("lets the Render and Live Server pages call the API, and no other origin", async () => {
  const preflight = (origin) =>
    app.inject({
      method: "OPTIONS",
      url: `/api/bmail/${email}/inbox/1`,
      headers: { origin, "access-control-request-method": "DELETE" },
    });
  const allowed = await preflight("https://bos2.onrender.com");
  assert.equal(allowed.statusCode, 204);
  assert.equal(allowed.headers["access-control-allow-origin"], "https://bos2.onrender.com");
  assert.match(allowed.headers["access-control-allow-methods"], /DELETE/);
  for (const origin of ["http://localhost:5500", "http://127.0.0.1:5500"]) {
    assert.equal((await preflight(origin)).headers["access-control-allow-origin"], origin);
  }
  assert.equal((await preflight("https://evil.example")).headers["access-control-allow-origin"], undefined);
});

test("changes a bmail address without giving the old one away", async () => {
  const first = `rename-${Date.now()}@example.com`;
  const second = `${first.split("@")[0]}@other.example`;
  const jwt = await token({ email: first });
  const jwt2 = await token({ email: second });
  const rename = (who, auth, name) =>
    app.inject({
      method: "PATCH",
      url: `/api/user-data/${who}`,
      headers: { authorization: `Bearer ${auth}` },
      payload: { name },
    });
  const old = (await call("POST", jwt, { userId }, first)).json().bmail;
  await call("POST", jwt2, { userId }, second);
  const oldName = old.split("@")[0];
  const newName = `new-${Date.now()}`;

  assert.equal((await rename(first, jwt, "no spaces")).statusCode, 400);
  assert.equal((await rename(first, jwt, newName.toUpperCase())).json().bmail, `${newName}@bmail.bos`);
  assert.equal((await rename(second, jwt2, newName)).statusCode, 409);
  assert.equal((await rename(second, jwt2, oldName)).statusCode, 409);
  assert.equal((await rename(first, jwt, oldName)).json().bmail, old);
});

test("owners and admins assign roles; only owners touch admins", async () => {
  const boss = await token({ email: OWNER });
  const [a, b] = ["a", "b"].map((n) => `role-${n}-${Date.now()}@example.com`);
  const jwtA = await token({ email: a });
  const jwtB = await token({ email: b });
  const roles = (who, jwt, payload) =>
    app.inject({
      method: payload ? "PATCH" : "GET",
      url: `/api/roles/${who}`,
      headers: { authorization: `Bearer ${jwt}` },
      ...(payload && { payload }),
    });

  const owner = (await call("POST", boss, { userId }, OWNER)).json();
  assert.equal(owner.role, "owner");
  const userA = (await call("POST", jwtA, { userId }, a)).json();
  const userB = (await call("POST", jwtB, { userId }, b)).json();
  assert.equal(userA.role, "user");

  assert.equal((await roles(a, jwtA)).statusCode, 403);
  assert.equal((await roles(a, jwtA, { bmail: userA.bmail, role: "admin" })).statusCode, 403);
  assert.equal((await roles(OWNER, boss, { bmail: userA.bmail, role: "owner" })).statusCode, 400);
  assert.equal((await roles(OWNER, boss, { bmail: userA.bmail, role: "admin" })).statusCode, 200);
  assert.equal((await roles(a, jwtA, { bmail: userB.bmail, role: "tester" })).statusCode, 200);
  assert.equal((await roles(a, jwtA, { bmail: userB.bmail, role: "admin" })).statusCode, 403);
  assert.equal((await roles(a, jwtA, { bmail: owner.bmail, role: "user" })).statusCode, 403);
  assert.equal((await call("GET", jwtB, undefined, b)).json().role, "tester");
});

test("forwards mail from every old address", async () => {
  const [me, them] = ["me", "them"].map((n) => `fwd-${n}-${Date.now()}@example.com`);
  const jwt = await token({ email: me });
  const theirs = await token({ email: them });
  const req = (method, url, auth, payload) =>
    app.inject({ method, url, headers: { authorization: `Bearer ${auth}` }, ...(payload && { payload }) });
  const first = (await call("POST", jwt, { userId }, me)).json().bmail;
  await call("POST", theirs, { userId }, them);
  const second = `fwd2-${Date.now()}`;
  await req("PATCH", `/api/user-data/${me}`, jwt, { name: second });
  await req("PATCH", `/api/user-data/${me}`, jwt, { name: `fwd3-${Date.now()}` });

  for (const to of [first, `${second}@bmail.bos`]) {
    assert.equal((await req("POST", `/api/bmail/${them}`, theirs, { to, subject: to, body: "" })).statusCode, 201);
  }
  const { messages } = (await req("GET", `/api/bmail/${me}/inbox`, jwt)).json();
  assert.deepEqual(messages.map((message) => message.to), [`${second}@bmail.bos`, first]);
});
