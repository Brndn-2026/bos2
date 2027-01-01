#BOS os for web

##NOTE:
note to the people confused on ISSUES.txt. i have a automation on vs code to check if the operating system is working good(if my copilot tokens aint in the drain again) and i have told that if theres issues message me and add it to ISSUES.txt

## API

One Node service serves the BOS pages and a typed REST API.

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/health` | 200 when the database is reachable |
| POST | `/api/user-data/:email` | Registers `{ "userId": "<uuid>" }` (201), or returns the existing record (200) |
| GET | `/api/user-data/:email` | Returns the record, 404 if not registered |
| PATCH | `/api/user-data/:email` | `{ "name": "<new name>" }` changes the bmail address, 409 if taken; old addresses forward |
| GET | `/api/roles/:email` | Everyone's bmail address and role (owners and admins) |
| PATCH | `/api/roles/:email` | `{ "bmail", "role": "admin" \| "tester" \| "user" }`; only owners change admins |
| GET | `/api/search?q=...` | Search pages published into Velo's MongoDB-backed index |
| GET | `/api/sites` | List published Velo sites for the marketplace |
| PUT | `/api/sites/:email/:slug` | Publish a Velo site and automatically index its pages |
| DELETE | `/api/sites/:email/:slug` | Unpublish the site and remove its pages from search |
| GET | `/sites/:slug/:page` | Serve a public Velo-generated page |
| GET | `/openapi.json` | OpenAPI description |

The copy of the pages at https://bos2.onrender.com calls this API at
https://bos-test-production.up.railway.app. So does VS Code Live Server
(port 5500), which means testing there uses production data.

The user-data routes need `Authorization: Bearer <Neon Auth JWT>` for a verified
account with the same email.

| Variable | Required | Default |
| --- | --- | --- |
| `DATABASE_URL` | yes | |
| `NEON_AUTH_URL` | no | the project's Neon Auth URL |
| `STORAGE_LIMIT_BYTES` | no | 1 GiB |
| `OWNER_EMAILS` | no | none (comma-separated sign-in emails that are owners) |
| `MONGODB_URI` | no | MongoDB Atlas connection string; Velo search returns 503 when unset |
| `MONGODB_DATABASE` | no | `velo` |
| `VELO_PUBLIC_ORIGIN` | no | `https://bos-test-production.up.railway.app` |
| `PORT` | no | 8080 |

Velo searches the public index with plain search terms or
`velo://search?q=your+terms`. Velo Studio at `/velo-studio.html` creates
text-based sites with up to 20 pages, and `/velo-marketplace.html` lists them.
Publishing makes the pages public and
automatically walks the site's generated navigation from `home`, indexing only
pages in that site. Unpublishing deletes both the public site and its search
entries. No arbitrary URLs are fetched by the server.

The Studio publishes with the verified account's Neon Auth token:

```http
PUT /api/sites/publisher@example.com/my-site
Authorization: Bearer <Neon Auth JWT>
Content-Type: application/json

{"name":"My site","accentColor":"#667bff","pages":[{"slug":"home","title":"Home","content":"Published page text"}]}
```

Sites and pages use lowercase URL slugs. Site content is plain text, rendered
as escaped HTML with scripts disabled. The Studio can publish up to 20 pages,
each with up to 10,000 characters. Search uses MongoDB's text index. Configure
MongoDB Atlas with `MONGODB_URI` and `MONGODB_DATABASE` in the service
environment; do not commit credentials.

```
docker compose up -d
npm install
DATABASE_URL=postgres://bos:bos@localhost:5432/bos npm run dev
npm test
```
