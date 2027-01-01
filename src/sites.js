import { Type } from "typebox";

const ErrorResponse = Type.Object({ error: Type.String() });
const Slug = Type.String({ pattern: "^[a-z0-9][a-z0-9-]{1,39}$" });
const SiteParams = Type.Object({
  email: Type.String({ format: "email", maxLength: 254 }),
  slug: Slug,
});
const PublicPageParams = Type.Object({
  slug: Slug,
  page: Slug,
});
const SiteBody = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 100 }),
  accentColor: Type.String({ pattern: "^#[0-9A-Fa-f]{6}$" }),
  pages: Type.Array(Type.Object({
    slug: Slug,
    title: Type.String({ minLength: 1, maxLength: 120 }),
    content: Type.String({ minLength: 1, maxLength: 10000 }),
  }, { additionalProperties: false }), { minItems: 1, maxItems: 20 }),
}, { additionalProperties: false });

const escapeHtml = (value) => value.replace(/[&<>"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
})[character]);

function renderPublishedPage(site, page) {
  const accentColor = /^#[0-9A-Fa-f]{6}$/.test(site.accentColor)
    ? site.accentColor
    : "#667bff";
  const navigation = site.pages.map((item) =>
    `<a href="/sites/${site.slug}/${item.slug}">${escapeHtml(item.title)}</a>`,
  ).join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(page.title)} - ${escapeHtml(site.name)}</title>
<style>
  :root { color-scheme: light; font-family: system-ui, sans-serif; color: #172033; background: #f5f7fb; }
  body { max-width: 900px; margin: 0 auto; padding: 32px 20px; }
  header { border-bottom: 4px solid ${accentColor}; padding-bottom: 18px; }
  h1 { margin: 0 0 16px; }
  nav { display: flex; flex-wrap: wrap; gap: 14px; }
  nav a { color: ${accentColor}; }
  main { padding: 28px 0; }
  .content { white-space: pre-wrap; line-height: 1.65; }
</style>
</head>
<body>
<header>
  <h1>${escapeHtml(site.name)}</h1>
  <nav aria-label="Site pages">${navigation}</nav>
</header>
<main>
  <h2>${escapeHtml(page.title)}</h2>
  <p class="content">${escapeHtml(page.content)}</p>
</main>
</body>
</html>`;
}

export function registerSites(app, { search, authorize, security }) {
  app.get(
    "/api/sites",
    {
      schema: {
        response: {
          200: Type.Object({
            sites: Type.Array(
              Type.Object({
                name: Type.String(),
                slug: Slug,
                pageCount: Type.Integer(),
                url: Type.String(),
              }),
            ),
          }),
          503: ErrorResponse,
        },
      },
    },
    async (request, reply) => {
      if (!search) {
        return reply.code(503).send({ error: "Velo publishing is unavailable" });
      }

      return { sites: await search.listPublishedSites(100) };
    },
  );

  app.put(
    "/api/sites/:email/:slug",
    {
      preValidation: authorize,
      schema: {
        security,
        params: SiteParams,
        body: SiteBody,
        response: {
          200: Type.Object({ url: Type.String(), pageCount: Type.Integer() }),
          201: Type.Object({ url: Type.String(), pageCount: Type.Integer() }),
          400: ErrorResponse,
          401: ErrorResponse,
          403: ErrorResponse,
          409: ErrorResponse,
          500: ErrorResponse,
          503: ErrorResponse,
        },
      },
    },
    async (request, reply) => {
      if (!search) {
        return reply.code(503).send({ error: "Velo publishing is unavailable" });
      }

      const name = request.body.name.trim();
      const pages = request.body.pages.map((page) => ({
        ...page,
        title: page.title.trim(),
        content: page.content.trim(),
      }));
      if (!name || pages.some((page) => !page.title || !page.content)) {
        return reply.code(400).send({ error: "Site name, page titles, and page text cannot be blank" });
      }

      const slugs = pages.map((page) => page.slug);
      if (!slugs.includes("home") || new Set(slugs).size !== slugs.length) {
        return reply.code(400).send({
          error: "Add one home page and use a unique slug for every page",
        });
      }

      try {
        const result = await search.publishSite(
          request.params.email.toLowerCase(),
          {
            ...request.body,
            name,
            pages,
            slug: request.params.slug,
          },
        );
        return reply
          .code(result.created ? 201 : 200)
          .send({ url: result.url, pageCount: result.pageCount });
      } catch (error) {
        if (error.code === 11000) {
          return reply.code(409).send({ error: "That Velo site address is already in use" });
        }
        throw error;
      }
    },
  );

  app.delete(
    "/api/sites/:email/:slug",
    {
      preValidation: authorize,
      schema: {
        security,
        params: SiteParams,
        response: {
          401: ErrorResponse,
          403: ErrorResponse,
          404: ErrorResponse,
          500: ErrorResponse,
          503: ErrorResponse,
        },
      },
    },
    async (request, reply) => {
      if (!search) {
        return reply.code(503).send({ error: "Velo publishing is unavailable" });
      }

      const removed = await search.unpublishSite(
        request.params.email.toLowerCase(),
        request.params.slug,
      );
      if (!removed) return reply.code(404).send({ error: "Published site not found" });
      return reply.code(204).send();
    },
  );

  app.get(
    "/sites/:slug/:page",
    { schema: { params: PublicPageParams } },
    async (request, reply) => {
      if (!search) {
        return reply.code(503).type("text/plain").send("Velo publishing is unavailable");
      }

      const site = await search.getPublishedSite(request.params.slug);
      const page = site?.pages.find((item) => item.slug === request.params.page);
      if (!site || !page) {
        return reply.code(404).type("text/plain").send("Published page not found");
      }

      reply
        .header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; object-src 'none'")
        .header("X-Content-Type-Options", "nosniff")
        .header("Referrer-Policy", "no-referrer")
        .type("text/html; charset=utf-8");
      return renderPublishedPage(site, page);
    },
  );
}
