import { MongoClient } from "mongodb";

function excerpt(content, query) {
  const text = content.replace(/\s+/g, " ").trim();
  const firstTerm = query.trim().split(/\s+/)[0]?.toLowerCase();
  const matchAt = firstTerm ? text.toLowerCase().indexOf(firstTerm) : -1;
  const start = matchAt > 100 ? matchAt - 100 : 0;
  const end = Math.min(text.length, start + 240);
  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
}

function crawlPublishedPages(sitePages) {
  const pagesBySlug = new Map(sitePages.map((page) => [page.slug, page]));
  const home = pagesBySlug.has("home") ? "home" : sitePages[0]?.slug;
  const queue = home ? [home] : [];
  const visited = new Set();
  const crawled = [];

  while (queue.length > 0 && crawled.length < 20) {
    const slug = queue.shift();
    if (visited.has(slug)) continue;
    visited.add(slug);

    const page = pagesBySlug.get(slug);
    if (!page) continue;

    crawled.push(page);
    // The generated navigation links every page, so the crawl stays inside this site.
    for (const linkedPage of sitePages) {
      if (!visited.has(linkedPage.slug)) queue.push(linkedPage.slug);
    }
  }

  return crawled;
}

export async function createSearchStore(uri, databaseName, publicOrigin) {
  const parsedOrigin = new URL(publicOrigin);
  if (
    !["http:", "https:"].includes(parsedOrigin.protocol) ||
    parsedOrigin.username ||
    parsedOrigin.password
  ) {
    throw new Error("VELO_PUBLIC_ORIGIN must be an HTTP(S) origin");
  }
  const origin = parsedOrigin.origin;
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });

  try {
    await client.connect();
    const database = client.db(databaseName);
    const pages = database.collection("velo_search_pages");
    const sites = database.collection("velo_sites");

    await pages.createIndex(
      { owner: 1, url: 1 },
      { unique: true, name: "velo_search_owner_url" },
    );
    await pages.createIndex(
      { owner: 1, siteSlug: 1 },
      { name: "velo_search_owner_site" },
    );
    await pages.createIndex(
      { title: "text", content: "text" },
      {
        name: "velo_search_text",
        weights: { title: 10, content: 1 },
      },
    );
    await sites.createIndex(
      { slug: 1 },
      { unique: true, name: "velo_sites_slug" },
    );
    await sites.createIndex(
      { published: 1, updatedAt: -1 },
      { name: "velo_sites_published" },
    );

    return {
      async listPublishedSites(limit = 100) {
        const results = await sites
          .find(
            { published: true },
            { projection: { _id: 0, name: 1, slug: 1, pages: 1, updatedAt: 1 } },
          )
          .sort({ updatedAt: -1 })
          .limit(limit)
          .toArray();

        return results.map((site) => ({
          name: site.name,
          slug: site.slug,
          pageCount: site.pages.length,
          url: new URL(`/sites/${site.slug}/home`, origin).href,
        }));
      },

      async publishSite(owner, site) {
        const now = new Date();
        const baseUrl = new URL(`/sites/${site.slug}`, origin).href;
        const crawled = crawlPublishedPages(site.pages);
        const documents = crawled.map((page) => ({
          owner,
          siteSlug: site.slug,
          url: `${baseUrl}/${page.slug}`,
          title: page.title,
          content: page.content,
          published: true,
          updatedAt: now,
        }));
        const session = client.startSession();
        let created = false;

        try {
          await session.withTransaction(async () => {
            const result = await sites.updateOne(
              { owner, slug: site.slug },
              {
                $set: {
                  name: site.name,
                  accentColor: site.accentColor,
                  pages: site.pages,
                  published: true,
                  updatedAt: now,
                },
                $setOnInsert: { owner, slug: site.slug, createdAt: now },
              },
              { upsert: true, session },
            );
            created = result.upsertedCount === 1;

            await pages.deleteMany({ owner, siteSlug: site.slug }, { session });
            if (documents.length > 0) {
              await pages.insertMany(documents, { session });
            }
          });
        } finally {
          await session.endSession();
        }

        return {
          created,
          url: `${baseUrl}/home`,
          pageCount: documents.length,
        };
      },

      async getPublishedSite(slug) {
        return sites.findOne({ slug, published: true });
      },

      async unpublishSite(owner, slug) {
        const session = client.startSession();
        let removed = false;

        try {
          await session.withTransaction(async () => {
            const site = await sites.findOne({ owner, slug, published: true }, { session });
            if (!site) return;

            await sites.deleteOne({ owner, slug }, { session });
            await pages.deleteMany({ owner, siteSlug: slug }, { session });
            removed = true;
          });
        } finally {
          await session.endSession();
        }

        return removed;
      },

      async search(query, limit) {
        const results = await pages
          .find(
            { published: true, $text: { $search: query } },
            {
              projection: {
                _id: 0,
                title: 1,
                url: 1,
                content: 1,
                score: { $meta: "textScore" },
              },
            },
          )
          .sort({ score: { $meta: "textScore" } })
          .limit(limit)
          .toArray();

        return results.map(({ title, url, content }) => ({
          title,
          url,
          snippet: excerpt(content, query),
        }));
      },

      close: () => client.close(),
    };
  } catch (error) {
    await client.close();
    throw error;
  }
}
