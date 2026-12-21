# Kelvin Support

Next.js App Router with strict TypeScript, Tailwind CSS, Drizzle ORM and libSQL. The initial page is a placeholder. The sample inbox and implementation guide live outside the application, in `../data/` and `../docs/`.

## Local setup

Run these commands inside the app directory with Node.js 22.18 and pnpm 12.26.

```sh
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm dev
```

Open [localhost:3000](http://localhost:3000). No credentials are required. Edit `src/app/page.tsx` to change the home page. The `@/` alias resolves to `src/`.

## Database

`pnpm db:migrate` creates `data/kelvin.db`, applies pending [migrations](drizzle/) and checks foreign key integrity. The directory is created automatically. The initial migration creates eight empty application tables. The sample importer is still planned.

Use `await getDb()` from `@/server/db` in Node.js server code. The connection opens on first use. Page requests and builds never apply migrations. Local and hosted databases have independent data.

### Schema changes

1. Update [schema.ts](src/server/db/schema.ts) and run `pnpm db:generate --name=describe_change`.
2. Review the generated SQL, especially table rebuilds, constraints and existing data. Keep the SQL and Drizzle metadata together in version control. Leave previously applied migrations intact.
3. Run `pnpm db:migrate` and `pnpm test`. Test upgrades on a populated copy before migrating persistent data.

### Turso and Vercel

Select this directory as the Vercel project root. Configure `DATABASE_URL` (a `libsql://` URL) and `DATABASE_AUTH_TOKEN` as server variables for each environment. Use different Turso databases for preview and production. See [.env.example](.env.example) for the format. Keep secrets out of Git and shell arguments.

Run migrations once per release from this directory in a trusted environment with the target credentials. The runner loads Next.js environment files, including `.env.local`. Verify the target and take a snapshot before changing persistent data. Pass just the hostname for Turso, replacing the example below.

```sh
pnpm db:migrate your-database.turso.io
```

The runner refuses a missing or mismatched remote hostname. Vercel requires both Turso variables when a connection opens. Verify preview before production. Hosted access has yet to be tested.

## Checks

Run `pnpm test`, `pnpm lint`, `pnpm typecheck` and `pnpm build` inside this directory. The database tests apply the real migration to isolated in-memory SQLite databases and require no credentials. Use `pnpm start` to serve a production build.
