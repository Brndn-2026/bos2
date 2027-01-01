import { Type } from "typebox";

const ErrorResponse = Type.Object({ error: Type.String() });

const SearchQuery = Type.Object({
  q: Type.String({ minLength: 2, maxLength: 200 }),
  limit: Type.Optional(Type.String({ pattern: "^[1-9][0-9]?$" })),
});

const SearchResult = Type.Object({
  title: Type.String(),
  url: Type.String(),
  snippet: Type.String(),
});

export function registerSearch(app, { search }) {
  app.get(
    "/api/search",
    {
      schema: {
        querystring: SearchQuery,
        response: {
          200: Type.Object({ results: Type.Array(SearchResult) }),
          400: ErrorResponse,
          500: ErrorResponse,
          503: ErrorResponse,
        },
      },
    },
    async (request, reply) => {
      if (!search) {
        return reply.code(503).send({ error: "Velo search is unavailable" });
      }

      const query = request.query.q.trim();
      if (query.length < 2) {
        return reply.code(400).send({ error: "Search query must have at least 2 characters" });
      }

      return {
        results: await search.search(
          query,
          Math.min(Number(request.query.limit ?? 20), 50),
        ),
      };
    },
  );

}
