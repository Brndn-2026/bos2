import assert from "node:assert/strict";
import { after, test } from "node:test";
import { buildApp } from "../src/app.js";

const email = "publisher@example.com";
let publishedSite = null;
const searchStore = {
  async search(query, limit) {
    assert.equal(query, "velo pages");
    assert.equal(limit, 20);
    return [{
      title: "Velo guide",
      url: "https://sites.example/guide",
      snippet: "How to publish a Velo site",
    }];
  },
  async publishSite(owner, site) {
    publishedSite = { ...site, owner };
    return {
      created: true,
      url: `https://sites.example/sites/${site.slug}/home`,
      pageCount: site.pages.length,
    };
  },
  async listPublishedSites() {
    if (!publishedSite) return [];
    return [{
      name: publishedSite.name,
      slug: publishedSite.slug,
      pageCount: publishedSite.pages.length,
      url: `https://sites.example/sites/${publishedSite.slug}/home`,
    }];
  },
  async getPublishedSite(slug) {
    return publishedSite?.slug === slug ? publishedSite : null;
  },
  async unpublishSite(owner, slug) {
    if (publishedSite?.owner !== owner || publishedSite.slug !== slug) return false;
    publishedSite = null;
    return true;
  },
};

const app = await buildApp({
  store: {},
  search: searchStore,
  verify: async (token) => ({
    email: token === "publisher-token" ? email : "other@example.com",
    emailVerified: true,
  }),
});

after(async () => app.close());

test("searches the public Velo index", async () => {
  const response = await app.inject("/api/search?q=velo%20pages");
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json().results, [{
    title: "Velo guide",
    url: "https://sites.example/guide",
    snippet: "How to publish a Velo site",
  }]);
});

test("publishes, serves, indexes, and removes a safe multi-page Velo site", async () => {
  const siteUrl = `/api/sites/${encodeURIComponent(email)}/sample-site`;
  const payload = {
    name: "Sample <Site>",
    accentColor: "#667bff",
    pages: [
      { slug: "home", title: "Home", content: "Welcome <script>alert(1)</script>" },
      { slug: "about", title: "About", content: "About this site" },
    ],
  };
  assert.equal((await app.inject({ method: "PUT", url: siteUrl, payload })).statusCode, 401);
  assert.equal((await app.inject({
    method: "PUT",
    url: siteUrl,
    headers: { authorization: "Bearer other-token" },
    payload,
  })).statusCode, 403);

  const published = await app.inject({
    method: "PUT",
    url: siteUrl,
    headers: { authorization: "Bearer publisher-token" },
    payload,
  });
  assert.equal(published.statusCode, 201);
  assert.equal(published.json().pageCount, 2);
  assert.equal((await app.inject("/api/sites")).json().sites.length, 1);

  for (const [url, title] of [
    ["/velo-studio.html", "Velo Studio"],
    ["/velo-marketplace.html", "Velo Marketplace"],
  ]) {
    const page = await app.inject(url);
    assert.equal(page.statusCode, 200);
    assert.match(page.body, new RegExp(title));
  }

  const page = await app.inject("/sites/sample-site/home");
  assert.equal(page.statusCode, 200);
  assert.match(page.headers["content-security-policy"], /default-src 'none'/);
  assert.match(page.body, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(page.body, /<script>alert/);

  const removed = await app.inject({
    method: "DELETE",
    url: siteUrl,
    headers: { authorization: "Bearer publisher-token" },
  });
  assert.equal(removed.statusCode, 204);
  assert.equal((await app.inject("/sites/sample-site/home")).statusCode, 404);
  assert.equal((await app.inject("/api/sites")).json().sites.length, 0);
});

test("requires a home page and unique page slugs", async () => {
  const response = await app.inject({
    method: "PUT",
    url: `/api/sites/${encodeURIComponent(email)}/invalid-site`,
    headers: { authorization: "Bearer publisher-token" },
    payload: {
      name: "Invalid",
      accentColor: "#667bff",
      pages: [
        { slug: "about", title: "About", content: "Page one" },
        { slug: "about", title: "Again", content: "Page two" },
      ],
    },
  });

  assert.equal(response.statusCode, 400);
});
