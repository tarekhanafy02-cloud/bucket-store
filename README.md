# Bucket Store

A tiny shop where people type their real name, browse a shelf of items, and press
**Want**. The shop owner (`tarekBird`) sees a live notification feed of who wants
what, can add items with photos, and is the only person who can change anyone's
name.

## What's inside

- **Express + SQLite** backend (`server/`) that stores every person, item, photo and
  want in `data.db`, so nothing is lost on refresh or restart.
- **React + Vite + Tailwind** front end (`client/`) with a dark shop theme.
- **Drizzle ORM** schema in `shared/schema.ts`.

## Put it online

The repo ships with a `render.yaml` blueprint. Render is the right host for this app because the shop keeps its data in a SQLite file, which needs a real server and a persistent disk (static hosts like GitHub Pages cannot run the API).

1. Push this repo to GitHub (already done).
2. Open the [Render blueprint deploy](https://render.com/deploy?repo=https://github.com/tarekhanafy02-cloud/bucket-store) link and connect the repo.
3. Approve the plan that includes the 1 GB disk mounted at `/var/data`; `DATABASE_FILE` is already pointed there, so items, users and name changes survive restarts and redeploys.

## Run it locally

```bash
npm install
cp .env.example .env      # optional, the defaults work
npm run db:push           # create/update the SQLite tables
npm run dev               # http://localhost:5000
```

Build and serve the production bundle:

```bash
npm run build
npm start
```

## How names work

1. First visit: you type your name. That name is yours.
2. There is no "switch name" button, so people can't rename themselves.
3. The shop owner can rename anyone from the **Names** panel in the header. Wants
   already recorded update to the new name automatically.
4. `tarekBird` is the one owner name. The first person to use it picks the owner
   passcode, and that passcode is required afterwards.

## Where your data lives

Everything (people, items, item photos, wants) is written to the SQLite file at
`DATABASE_FILE` (default `./data.db`). Photos are stored as compressed data URLs in
the same file, so a single file is a complete backup.

For hosting, point `DATABASE_FILE` at a persistent volume. Static-only hosts such
as GitHub Pages can't run the server; deploy the repo to a Node host (Render,
Railway, Fly.io, a VPS, or Vercel with a Node runtime) and keep the database on
persistent storage.

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `5000` | Port the server listens on |
| `DATABASE_FILE` | `./data.db` | Path to the SQLite database |
| `VITE_API_BASE` | empty | Absolute API origin when the API isn't on the same origin |

## Scripts

- `npm run dev` – development server with hot reload
- `npm run build` – production build into `dist/`
- `npm start` – run the production server
- `npm run db:push` – sync the Drizzle schema to SQLite
- `npm run typecheck` – TypeScript check
