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
| `PORT` | no | 8080 |

```
docker compose up -d
npm install
DATABASE_URL=postgres://bos:bos@localhost:5432/bos npm run dev
npm test
```
