# Running it yourself

You need Node 22 or newer and Docker.

```
docker compose up -d
npm install
DATABASE_URL=postgres://bos:bos@localhost:5432/bos npm run dev
npm test
```

On Windows PowerShell, set the variable first:

```
$env:DATABASE_URL="postgres://bos:bos@localhost:5432/bos"
npm run dev
```

Then open http://localhost:8080/login.html

## Live Server
VS Code Live Server (port 5500) also works. It uses the **live** API, so changes you make there are real. Turn on **Allow Localhost** in Neon Auth.

## Where things run
- Pages: https://bos2.onrender.com
- API: https://bos-test-production.up.railway.app, deployed from `main`
- Sign-in: Neon Auth
- Data: Postgres

The API routes and server variables are listed in the README.
